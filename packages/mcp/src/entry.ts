/**
 * Whether the server module is what this process was started to run, or was only imported.
 *
 * The short npm name `archlang-mcp` (`short-names/`) has a `cli.js` that does nothing but import this
 * package's server. In a global install that file is the command, so the process's script is never the server
 * itself, and a check for that alone ended `npm i -g archlang-mcp` without a word (its version 1.0.0).
 */
import { readFileSync, realpathSync } from "node:fs";
import { basename, dirname, join } from "node:path";

/** The short name's package, told by the `name` in its package.json, never by its folder. */
const SHORT_NAME = "archlang-mcp";

/**
 * True when `script` (`process.argv[1]`) is the module at `self`, or the short name's `cli.js`. Real paths on both
 * sides, so a link in `node_modules/.bin` or a global `bin` still matches. Anything unreadable is a plain import:
 * code that imports the server must never find it started.
 */
export function isEntry(script: string | undefined, self: string): boolean {
  if (script === undefined) return false;
  try {
    const real = realpathSync(script);
    if (real === realpathSync(self)) return true;
    if (basename(real) !== "cli.js") return false;
    return JSON.parse(readFileSync(join(dirname(real), "package.json"), "utf8"))?.name === SHORT_NAME;
  } catch {
    return false;
  }
}
