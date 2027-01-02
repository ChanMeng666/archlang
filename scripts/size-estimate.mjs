#!/usr/bin/env node
/**
 * `npm run size:estimate`: what a change adds to one playground entry's download, in seconds instead of the
 * two minutes `npm run size:embed` spends on both builds (card RM9.515).
 *
 * AN ESTIMATE, NEVER THE VERDICT. It bundles ONE entry and everything that entry imports statically with
 * esbuild, straight from the sources (no `npm run build`), minifies it and gzips the result as one file. The
 * site is built by Vite, which minifies otherwise and splits the same code over several chunks, each gzipped
 * alone, so the total differs from `size:embed`'s by a few per cent. The DIFFERENCE against the base is what
 * it is for: did this wording cost 40 bytes or 400? CI's startup-chunks gate judges the budgets.
 *
 *   node scripts/size-estimate.mjs [entry] [--base <ref>] [--json]
 *     entry        a module, from the repository root (default playground/src/actions.ts: the header actions
 *                  with the compiler, `describe` and the examples, most of the first use's path)
 *     --base <ref> what to compare with (default: the merge base with origin/main)
 *     --json       one JSON object on stdout
 * The base's sources are unpacked with `git archive` into a temporary folder and removed again; packages come
 * from this checkout's node_modules for both sides. Exit 0, or 2 when a side cannot be bundled or read.
 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { build } from "esbuild";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
export const DEFAULT_ENTRY = "playground/src/actions.ts";

/** The specifiers `playground/vite.config.js` resolves to the built core, here to the source each is built from. */
export const CORE_ALIASES = {
  "archlang/review": "src/cli/review.ts",
  "archlang/inspect-path": "src/inspect-path.ts",
  "archlang/share": "src/share.ts",
  "archlang/error-catalog": "src/error-catalog.ts",
  "archlang/compile-path": "src/compile-path.ts",
  "archlang/describe-path": "src/describe-path.ts",
  "archlang/pdf-path": "src/pdf-path.ts",
  "archlang/site-keeps-path": "src/site-keeps-path.ts",
  "archlang/lint-path": "src/lint-path.ts",
  "archlang/keep-measures-path": "src/keep-measures-path.ts",
  "archlang/edit-advice-path": "src/edit-advice-path.ts",
  "archlang/opening-measure": "src/opening-measure.ts",
  "archlang/annotation-settle": "src/annotation-settle.ts",
  "archlang/scene-annotations": "src/scene-annotations.ts",
  "archlang/text-cuts": "src/text-cuts.ts",
  archlang: "src/index.ts",
  "@chanmeng666/archlang-3d/browser": "packages/archlang-3d/src/browser.ts",
  "@chanmeng666/archlang-3d": "packages/archlang-3d/src/index.ts",
  "@chanmeng666/archlang": "src/index.ts",
};

/** The gzip bytes of `entry` and its static imports, minified as one file, read from the tree at `root`. */
export async function estimate(root, entry, modules = join(ROOT, "node_modules")) {
  const out = await build({
    absWorkingDir: root,
    entryPoints: [entry],
    outdir: join(root, "size-estimate-out"),
    write: false,
    bundle: true,
    minify: true,
    format: "esm",
    target: "es2022",
    platform: "browser",
    nodePaths: [modules],
    logLevel: "silent",
    // Bytes that are no script: fonts, pictures and styles are other requests.
    loader: { ".css": "empty", ".woff2": "empty", ".wasm": "empty", ".arch": "text", ".svg": "text", ".md": "text" },
    define: { __ARCHLANG_VERSION__: '"0.0.0"' },
    plugins: [
      {
        name: "static-only",
        setup(b) {
          // A dynamic import is a chunk of its own, loaded later. Node built-ins are lazy back ends' only.
          b.onResolve({ filter: /.*/ }, (a) => {
            if (a.kind === "dynamic-import" || a.path.startsWith("node:")) return { path: a.path, external: true };
            const src = Object.hasOwn(CORE_ALIASES, a.path) ? CORE_ALIASES[a.path] : undefined;
            return src === undefined ? undefined : { path: join(root, src) };
          });
        },
      },
    ],
  });
  return gzipSync(out.outputFiles.find((f) => f.path.endsWith(".js"))?.contents ?? new Uint8Array()).length;
}

/** The report's lines. */
export const report = ({ entry, now, base, ref }) => [
  `${entry} with what it imports statically: about ${now.toLocaleString("en-US")} B gzip`,
  base === null
    ? `(not in ${ref}: nothing to compare with)`
    : `${now >= base ? "+" : ""}${(now - base).toLocaleString("en-US")} B against ${ref} (about ${base.toLocaleString("en-US")} B)`,
  "An estimate from the sources: `npm run size:embed` measures the build, and CI judges the budgets.",
];

async function cli(argv) {
  const json = argv.includes("--json");
  const at = argv.indexOf("--base");
  const rest = argv.filter((a, i) => a !== "--json" && a !== "--base" && !(at >= 0 && i === at + 1));
  if (rest.length > 1 || rest.some((a) => a.startsWith("-")) || (at >= 0 && !argv[at + 1])) {
    console.error("usage: node scripts/size-estimate.mjs [entry] [--base <ref>] [--json]");
    return 2;
  }
  const entry = (rest[0] ?? DEFAULT_ENTRY).replaceAll("\\", "/").replace(/^\.\//, "");
  if (!existsSync(join(ROOT, entry))) {
    console.error(`size-estimate: no ${entry} (a path from the repository root)`);
    return 2;
  }
  const git = (...args) => execFileSync("git", args, { cwd: ROOT, maxBuffer: 1 << 28 });
  const dir = mkdtempSync(join(tmpdir(), "size-estimate-"));
  try {
    const ref = at >= 0 ? argv[at + 1] : git("merge-base", "HEAD", "origin/main").toString().trim();
    const sha = git("rev-parse", "--verify", `${ref}^{commit}`).toString().trim();
    const tree = join(dir, "base");
    mkdirSync(tree);
    execFileSync("tar", ["-xf", "-", "-C", tree], {
      input: git(
        "archive",
        sha,
        "--",
        "src",
        "playground",
        "examples",
        "site-shared",
        "packages",
        "package.json",
        "tsconfig.json",
      ),
      stdio: ["pipe", "ignore", "inherit"],
    });
    const [now, base] = await Promise.all([
      estimate(ROOT, entry),
      existsSync(join(tree, entry)) ? estimate(realpathSync(tree), entry) : null,
    ]);
    const r = { entry, now, base, delta: base === null ? null : now - base, ref: sha.slice(0, 9), estimate: true };
    console.log(json ? JSON.stringify(r) : report(r).join("\n"));
    return 0;
  } catch (e) {
    console.error(`size-estimate: ${e instanceof Error ? e.message : e}`);
    return 2;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const isEntry = (() => {
  try {
    return realpathSync(fileURLToPath(import.meta.url)) === realpathSync(process.argv[1] ?? "");
  } catch {
    return false;
  }
})();
if (isEntry) process.exitCode = await cli(process.argv.slice(2));
