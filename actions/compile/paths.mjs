import { existsSync, realpathSync } from "node:fs";
import { basename, dirname, isAbsolute, join, normalize, relative, resolve, sep } from "node:path";

/** Where `-o` points: beside the source by default (`--json` writes nothing without `-o`). */
function outputFor(file, workspace, outDir) {
  if (outDir === "") return file.replace(/\.arch$/i, "") + ".svg";
  const rel = isAbsolute(file) ? relative(workspace, file) : normalize(file);
  const safe = rel.startsWith("..") || isAbsolute(rel) ? rel.split(sep).pop() : rel;
  return join(outDir, safe.replace(/\.arch$/i, "") + ".svg");
}

// Match storeyTarget in src/cli/io.ts. CLI pins before 1.53 used only the suffix.
function storeyTarget(out, level, templates) {
  if (templates && out.includes("{level}")) return out.replaceAll("{level}", String(level));
  return out.slice(0, -".svg".length) + `.L${level}.svg`;
}

// Match archlang batch's case policy on every runner. Two paths through
// different directory links can name the same SVG even before it exists.
function outputKey(target) {
  const dir = dirname(target);
  return resolve(existsSync(dir) ? realpathSync(dir) : dir, basename(target)).toLowerCase();
}

/** Only return work to the writer once every destination has been reserved. */
export function planOutputs(files, { describe, workspace, outDir, version }) {
  const [major, minor] = version.split(".").map(Number);
  const templates = version === "local" || major > 1 || (major === 1 && minor >= 53);
  const claimed = new Map();
  const jobs = [];
  for (const file of files) {
    const info = describe(file);
    if (!info) continue;
    const out = outputFor(file, workspace, outDir);
    for (const page of info.levels?.length ? info.levels : [null]) {
      const target = page ? storeyTarget(out, page.level, templates) : out;
      const key = outputKey(target);
      const first = claimed.get(key);
      if (first !== undefined) {
        return { error: `${first} and ${file} would both write ${target}. Rename one source or narrow the files input.` };
      }
      claimed.set(key, file);
    }
    jobs.push({ file, out });
  }
  return { jobs };
}
