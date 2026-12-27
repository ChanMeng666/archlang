#!/usr/bin/env node
/**
 * Is `dist/` built from this `src/`? The workspaces' typechecks resolve the core through `dist/`, so one built
 * before the tree moved on reports errors that no source has (card RM9.515): a cloud session starts from a
 * container whose `dist/` can be days older than its checkout.
 *
 *   node scripts/dist-fresh.mjs            say so on stderr when it is missing or behind; always exit 0
 *   node scripts/dist-fresh.mjs --reading  note what a build is about to read (the start of `npm run build`)
 *   node scripts/dist-fresh.mjs --stamp    record that note as what `dist/` was built from (its end)
 *
 * The record is a digest of `src/`, `site-shared/`, the Markdown renderer, `tsup.config.ts`, `tsconfig.json` and the installed versions of tsup and its esbuild, kept in this worktree's git directory: no commit, no
 * package holds it. It is taken before the build, so a source edited while tsup runs reads "behind". Without a
 * record as new as the build (a `dist/` copied in, a bare `tsup`), file times decide: a source newer than the build is
 * "behind". That is wrong for a file rewritten with the same text, and it cannot tell for a `dist/` copied without
 * its times, which looks new whatever it was built from. Zero dependencies.
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const BUILT = "dist/index.d.ts";

const filesIn = (dir) =>
  readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile())
    .map((e) => join(e.parentPath ?? e.path, e.name));

const sources = (root) =>
  [
    ...filesIn(join(root, "src")),
    ...(existsSync(join(root, "site-shared")) ? filesIn(join(root, "site-shared")) : []),
    join(root, "packages/markdown/src/render.ts"),
    join(root, "tsup.config.ts"),
    join(root, "tsconfig.json"),
  ]
    .filter((f) => existsSync(f))
    .sort();

/** The version of `name` as Node finds it from `dir`, or null, and the folder it is in. */
function installed(dir, name) {
  for (let d = dir; ; d = dirname(d)) {
    const at = join(d, "node_modules", name);
    if (existsSync(join(at, "package.json")))
      return { at: realpathSync(at), version: JSON.parse(readFileSync(join(at, "package.json"), "utf8")).version };
    if (dirname(d) === d) return { at: dir, version: null };
  }
}

/** The digest of what a build of `root` reads, and of the tools that build it. */
export function sourceDigest(root) {
  const h = createHash("sha256");
  for (const f of sources(root))
    h.update(`${f.slice(root.length).replaceAll("\\", "/")}\0`)
      .update(readFileSync(f))
      .update("\0");
  const tsup = installed(root, "tsup");
  h.update(`tsup ${tsup.version}\0esbuild ${installed(tsup.at, "esbuild").version}\0`);
  return h.digest("hex");
}

/** Where this worktree keeps the record, or null outside a git checkout. */
function stampPath(root) {
  try {
    const p = execFileSync("git", ["rev-parse", "--git-path", "archlang-dist.built"], {
      cwd: root,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    });
    return resolve(root, p.trim());
  } catch {
    return null;
  }
}

/** Note what the build that starts now reads. */
export function noteReading(root) {
  const at = stampPath(root);
  if (at !== null) writeFileSync(`${at}.reading`, `${sourceDigest(root)}\n`);
}

/** The build has ended: the note becomes the record of `dist/`. Without a note, nothing is recorded. */
export function stamp(root) {
  const at = stampPath(root);
  if (at === null || !existsSync(`${at}.reading`)) return;
  writeFileSync(at, readFileSync(`${at}.reading`));
  rmSync(`${at}.reading`);
}

/** Whether the record says this `dist/` was built from this source; file times prove nothing here. */
export function builtFromThis(root) {
  const built = statSync(join(root, BUILT), { throwIfNoEntry: false });
  const at = stampPath(root);
  const record = at === null ? undefined : statSync(at, { throwIfNoEntry: false });
  if (built === undefined || record === undefined || record.mtimeMs < built.mtimeMs) return false;
  return readFileSync(at, "utf8").trim() === sourceDigest(root);
}

/** `"missing"`, `"behind"` or `"fresh"`. */
export function distState(root) {
  const built = statSync(join(root, BUILT), { throwIfNoEntry: false });
  if (built === undefined) return "missing";
  const at = stampPath(root);
  const record = at === null ? undefined : statSync(at, { throwIfNoEntry: false });
  if (record !== undefined && record.mtimeMs >= built.mtimeMs)
    return readFileSync(at, "utf8").trim() === sourceDigest(root) ? "fresh" : "behind";
  return sources(root).some((f) => statSync(f).mtimeMs > built.mtimeMs) ? "behind" : "fresh";
}

/** What to tell whoever is about to typecheck against it, or undefined when it is fresh. */
export const distNote = (state) =>
  state === "fresh"
    ? undefined
    : (state === "missing"
        ? "dist/ is not built"
        : "dist/ was built from another src/ tree, site-shared/ tree, packages/markdown/src/render.ts or build config, " +
          "or with another version of tsup or esbuild") +
      ", and the workspace typechecks read the core from it, so they can report errors that are not in the source. " +
      "Run `npm run build` first.";

const isEntry = (() => {
  try {
    return realpathSync(fileURLToPath(import.meta.url)) === realpathSync(process.argv[1] ?? "");
  } catch {
    return false;
  }
})();
if (isEntry) {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
  if (process.argv.includes("--reading")) noteReading(root);
  else if (process.argv.includes("--stamp")) stamp(root);
  else {
    const note = distNote(distState(root));
    if (note !== undefined) console.error(`dist-fresh: ${note}`);
  }
}
