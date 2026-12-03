/**
 * The page's synchronous compiles' `World` (card SR8.2, libs.ts): the compiler's in-memory World over
 * the bundled library modules, for a source that may import once they have loaded; nothing (no
 * World, as before that card) for any other source. A module of its own beside libs.ts, because it
 * imports the compiler door and libs.ts must not (examples.ts imports libs.ts, and loads before
 * the compiler). The compile worker does not import it: it builds its World from the request's
 * `files` (compile-worker.ts `compileOptionsFor`), since a worker never loads the map itself.
 */
import type { World } from "archlang";
import { makeVirtualWorld } from "./compiler.js";
import { type LibFiles, libFilesNow } from "./libs.js";

/** `{ world }` over `files` when there are any, else `{}`: spread into a compile's options. */
export const worldOf = (files: LibFiles | undefined): { world?: World } =>
  files ? { world: makeVirtualWorld({ ...files }) } : {};

/** `{ world }` for compiling `source` on the page now (libs.ts `libFilesNow`), else `{}`. */
export const worldFor = (source: string): { world?: World } => worldOf(libFilesNow(source));
