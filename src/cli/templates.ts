/**
 * The plans `archlang new --template` can write (backlog U.16): the built-in starter, and the
 * example plans the package ships, copied as they are. No template is written by hand here, so one
 * can never fall behind the example it is.
 *
 * Read-only file access under the package's `examples/`; `src/cli/commands-meta.ts` writes the copy.
 */

import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve as resolvePath } from "node:path";
import { HERE } from "./io.js";

/** The name of the built-in plan `archlang new` writes when no template is named. */
export const DEFAULT_TEMPLATE = "starter";

export interface Template {
  name: string;
  /** The plan's own name. */
  title: string;
  source: string;
}

const EXT = ".arch";

/** An example that imports a module does not work alone in another folder, so it is no template. */
const IMPORTS = /^\s*import\b/m;
const TITLE = /^\s*plan\s+"([^"]*)"/m;

/** `examples/` relative to this module (shipped at the package root), or `null`. */
function examplesDir(): string | null {
  for (const rel of ["../examples", "../../examples"]) {
    const dir = resolvePath(HERE, rel);
    if (statSync(dir, { throwIfNoEntry: false })?.isDirectory()) return dir;
  }
  return null;
}

/** Every template: the starter first, then the examples by name; `null` when `examples/` is not there. */
export function listTemplates(starter: string): Template[] | null {
  const dir = examplesDir();
  if (dir === null) return null;
  const shipped = readdirSync(dir)
    .filter((f) => f.endsWith(EXT))
    .map((f) => f.slice(0, -EXT.length))
    .sort()
    .map((name) => ({ name, source: readFileSync(join(dir, name + EXT), "utf8") }))
    .filter((t) => !IMPORTS.test(t.source));
  return [{ name: DEFAULT_TEMPLATE, source: starter }, ...shipped].map((t) => ({
    ...t,
    title: TITLE.exec(t.source)?.[1] ?? t.name,
  }));
}
