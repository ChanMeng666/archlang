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
import { mentionsDeferred, openingsReady } from "./openings-page.js";
import { openingReader } from "./site-keeps-page.js";
import { SITE_KEEPS_WAIT_MS, soon } from "./site-keeps.js";
// By the gallery's module, which every page that runs this has: on its own it would be one more request.
import { toolsFor, toolsLeft } from "./examples.js";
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
 * both parse roofs and seated islands without resolving imports or measuring jambs. */
export function withPlan<T>(source: string, read: () => T | Promise<T>, localOnly = false): T | Promise<T> {
  const files = libFilesNow(source);
  const loading = !localOnly && !files && libFilesFor(source);
  function prepare(map?: LibFiles, force = false): T | Promise<T> {
    const opening = force
      ? openingReader()
      : localOnly
        ? mentionsDeferred(source) && openingReader()
        : openingsReady(source, map);
    const tools = localOnly ? undefined : toolsFor(source, force);
    // Each is a promise only while it loads.
    const loads = [opening, tools].some((load) => load instanceof Promise);
    const go = () =>
      force || (opening && (tools || localOnly)) ? read() : withOpeningRetry(read, () => prepare(map, true));
    if (!loads) return go();
    // A speculative load may be for a label. Let the real reader decide
    // on failure, but never repeat a confirmed miss after a failed load.
    // What was in already is not news: a replay that gets nothing new would miss again.
    const wait = (load: typeof tools | false, ms?: number) =>
      load instanceof Promise ? soon(load, ms) : Promise.resolve(undefined);
    const openingIn = wait(opening);
    const toolsIn = wait(tools, toolsLeft(SITE_KEEPS_WAIT_MS));
    const both = () =>
      Promise.all([openingIn, toolsIn]).then((urls) => {
        if (force && !urls.some(Boolean)) throw OPENING_FAILED;
        return go();
      });
    if (!force || !(opening instanceof Promise && tools instanceof Promise)) return both();
    // As the compile client does: a replay goes when the tools are in, and waits for a late reader only if it must.
    let settled = false;
    void openingIn.then(() => (settled = true));
    return toolsIn.then((url) => (url && !settled ? withOpeningRetry(go, both) : both()));
  }
  return loading ? loading.catch(() => undefined).then(prepare) : prepare(files);
}
