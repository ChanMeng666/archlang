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
import { OPENING_FAILED, withOpeningRetry } from "./opening-reader.js";
import { mentionsDormer, openingsReady } from "./openings-page.js";
import { openingReader } from "./site-keeps-page.js";
import { soon } from "./site-keeps.js";
// By the gallery's module, which every page that runs this has: on its own it would be one more request.
import { toolsFor } from "./examples.js";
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

/** A press or editor replacement can precede its render. Keep warm reads
 * synchronous (notably clipboard writes). Format and completion read only the document:
 * both parse dormers without resolving imports or measuring jambs. */
export function withPlan<T>(source: string, read: () => T | Promise<T>, localOnly = false): T | Promise<T> {
  const files = libFilesNow(source);
  const loading = !localOnly && !files && libFilesFor(source);
  function prepare(map?: LibFiles, force = false): T | Promise<T> {
    const opening = force
      ? openingReader()
      : localOnly
        ? mentionsDormer(source) && openingReader()
        : openingsReady(source, map);
    const tools = localOnly ? undefined : toolsFor(source, force);
    // Each is a promise only while it loads.
    const loads = [opening, tools].filter((load) => load instanceof Promise);
    const go = () =>
      force || (opening && (tools || localOnly)) ? read() : withOpeningRetry(read, () => prepare(map, true));
    if (!loads.length) return go();
    // A speculative load may be for a label. Let the real reader decide
    // on failure, but never repeat a confirmed miss after a failed load.
    return Promise.all(loads.map((load) => soon(load))).then((urls) => {
      if (force && !urls.some(Boolean)) throw OPENING_FAILED;
      return go();
    });
  }
  return loading ? loading.catch(() => undefined).then(prepare) : prepare(files);
}
