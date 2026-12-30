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
import { openingsReady } from "./site-keeps-page.js";
import { soon } from "./site-keeps.js";
import { type LibFiles, libFilesFor, libFilesNow } from "./libs.js";

/**
 * One World per library map (libs.ts loads one, once): the core's compile and resolve memos key on
 * the World's identity, so the page's compiles of an importing plan share their entries.
 */
const WORLDS = new WeakMap<LibFiles, World>();

/** `{ world }` over `files` when there are any, else `{}`: spread into a compile's options. */
export function worldOf(files: LibFiles | undefined): { world?: World } {
  if (!files) return {};
  let world = WORLDS.get(files);
  if (!world) {
    world = makeVirtualWorld({ ...files });
    WORLDS.set(files, world);
  }
  return { world };
}

/** `{ world }` for compiling `source` on the page now (libs.ts `libFilesNow`), else `{}`. */
export const worldFor = (source: string): { world?: World } => worldOf(libFilesNow(source));

/** A press or editor replacement can precede its render. Wait for the same
 * library texts and opening reader. Already prepared plans stay synchronous. */
export function preparePlan(source: string): Promise<void> | undefined {
  const files = libFilesNow(source);
  const loading = !files && libFilesFor(source);
  // As in the worker, unavailable libraries leave imports unresolved.
  // A failed measurement load matters only if the compiler calls the reader.
  function prepare(map?: LibFiles) {
    const ready = openingsReady(source, map);
    if (ready && typeof ready !== "string") return soon(ready).then(() => {});
  }
  return loading ? loading.catch(() => undefined).then(prepare) : prepare(files);
}
