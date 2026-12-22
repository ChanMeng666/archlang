// The biome steps of `npm run check:quick` (`scripts/check-quick.mjs`), kept apart so they can be tested
// (`test/biome-steps.test.ts`; backlog SR.8, roadmap RM0.11 (2)).
//
// `--no-errors-on-unmatched`: biome skips some paths by itself (`package-lock.json`, with nothing in
// `biome.jsonc` or `.gitignore` naming it) and others by `biome.jsonc`'s `files.includes` (generated files
// such as `src/context-size.ts`). Handed only such paths, biome exits non-zero with "No files were processed
// in the specified paths", and the gate stopped before tsc, drift and the tests. With the flag it exits 0
// there and still fails on a real finding in any file it does check.
//
// On Windows the steps run through cmd.exe (`shell: true`), which splits arguments on spaces and reads
// `^ % & | < > ( )`: a path with any of them is quoted, which keeps spaces, `^`, `&`, `|`, `<`, `>` and
// parentheses intact. cmd.exe still expands a defined `%NAME%` inside quotes, and the flag lets a path that
// does not exist pass silently, so a file named with one would go unchecked; no tracked path has a `%`.

/** One command line per chunk of files whose names total under this: cmd.exe refuses a line past 8191 characters. */
export const BIOME_CHUNK_CHARS = 6000;

/**
 * @param {readonly string[]} files the changed files biome should check
 * @param {{ fix?: boolean, win32?: boolean }} [opts]
 * @returns {{ name: string, cmd: string, args: string[] }[]}
 */
export function biomeSteps(files, opts = {}) {
  const win32 = opts.win32 ?? process.platform === "win32";
  const arg = (f) => (win32 && /[\s^%&|<>()]/.test(f) ? `"${f}"` : f);
  const chunks = [];
  for (const f of files.map(arg)) {
    const last = chunks[chunks.length - 1];
    if (last && last.join(" ").length + f.length + 1 < BIOME_CHUNK_CHARS) last.push(f);
    else chunks.push([f]);
  }
  const steps = [];
  let done = 0;
  for (const chunk of chunks) {
    steps.push({
      name: `biome (${chunk.length} files${chunks.length > 1 ? `, ${done + 1}-${done + chunk.length} of ${files.length}` : ""})`,
      cmd: "npx",
      args: ["biome", "check", "--no-errors-on-unmatched", ...(opts.fix ? ["--write"] : []), ...chunk],
    });
    done += chunk.length;
  }
  return steps;
}
